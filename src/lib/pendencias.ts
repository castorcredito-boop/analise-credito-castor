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

/** Descobre a coluna pelo nome do cabeçalho. */
const CAMPOS: [keyof Pendencia, RegExp][] = [
  ["empresa", /^(emp|empresa|filial)/],
  ["codigo", /^(cod|codigo)( ?cli| do cliente)?$|cod.*cliente/],
  ["cliente", /cliente|razao|nome/],
  ["pedido", /pedido|^ped/],
  ["emissao", /emissao|^data|dt/],
  ["motivo", /motivo|^mot/],
  ["pagamento", /pagamento|condicao|cond|forma|bandeira/],
  ["vendedor", /vendedor|repres/],
  ["valor", /valor|total/],
];

export function parseData(s: string): Date | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return null;
  const ano = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return new Date(ano, Number(m[2]!) - 1, Number(m[1]!));
}

/** Lê o texto colado (linhas separadas por TAB, como vem ao copiar uma tabela do navegador). */
export function parseColado(texto: string): Pendencia[] {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return [];
  const sep = linhas[0]!.includes("\t") ? "\t" : ";";
  const cab = linhas[0]!.split(sep).map(norm);
  const idx: Partial<Record<keyof Pendencia, number>> = {};
  for (const [campo, re] of CAMPOS) {
    const i = cab.findIndex((h, j) => re.test(h) && !Object.values(idx).includes(j));
    if (i >= 0) idx[campo] = i;
  }
  // Painel Castor: "Cliente" = código e "Nome Cliente" = razão social.
  const nomeCli = cab.findIndex((h) => /nome.*cliente/.test(h));
  const cli = cab.indexOf("cliente");
  if (nomeCli >= 0 && cli >= 0) { idx.cliente = nomeCli; idx.codigo = cli; }
  const marca = cab.indexOf("marca");
  return linhas.slice(1).map((l) => {
    const c = l.split(sep);
    const g = (k: keyof Pendencia) => (idx[k] !== undefined ? (c[idx[k]!] ?? "").trim() : "");
    return {
      empresa: g("empresa"), codigo: g("codigo"), cliente: g("cliente"), pedido: g("pedido"),
      emissao: parseData(g("emissao")), motivo: g("motivo"), pagamento: [g("pagamento"), marca >= 0 ? (c[marca] ?? "").trim() : ""].filter(Boolean).join(" "),
      vendedor: g("vendedor"), valor: g("valor"),
    };
  }).filter((p) => p.pedido || p.codigo);
}

/** Classifica o tipo de pendência garantindo a leitura correta do motivo 20 e separando ordens de pagamento do prazo. */
export function tipoDe(p: Pendencia): TipoPendencia {
  // Extrai qualquer número presente no campo motivo (ex: "Motivo 20" -> "20")
  const numMotivo = p.motivo.replace(/\D/g, "");
  if (numMotivo === "20") return "motivo20";

  const textoAnalise = norm(`${p.pedido} ${p.pagamento}`);

  if (textoAnalise.includes("blu")) return "blu";
  if (textoAnalise.includes("cielo") || textoAnalise.includes("tef")) return "cielo";

  // Identifica termos descritivos que NÃO devem ir para a aba de prazo (como ordem de pagamento, sem débito, etc.)
  if (
    textoAnalise.includes("ordem de p") || 
    textoAnalise.includes("ordem de pagamento") || 
    textoAnalise.includes("sem debito") || 
    textoAnalise.includes("sem débito")
  ) {
    return "outros";
  }
  
  // Apenas se contiver números e não for os casos acima, classifica como prazo
  if (/\d/.test(textoAnalise)) {
    return "prazo";
  }

  return "outros";
}

export function diasEmAberto(emissao: Date | null, hoje = new Date()): number | null {
  if (!emissao) return null;
  const h = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.max(0, Math.round((h.getTime() - emissao.getTime()) / 86_400_000));
}

/** Prazo até o cancelamento automático, em dias a partir da emissão. */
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
      "Observação: Os pedidos são liberados automaticamente após a aprovação do cliente no portal BLU, agendamentos de pagamento (aprovar o pedido sem saldo) não libera o pedido, nem evita o cancelamento. Caso o pedido seja cancelado, não será possível reenviá-lo, sendo necessário refazه‌-lo.",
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

/** Favorito do navegador: lê a tabela do painel aberto e copia para a área de transferência. */
export const BOOKMARKLET = "javascript:" + encodeURIComponent(`(function(){var t=[].slice.call(document.querySelectorAll('table')).sort(function(a,b){return b.rows.length-a.rows.length})[0];if(!t||t.rows.length<2){alert('A tabela ainda não carregou. Aguarde a página terminar de carregar e clique de novo.');return}var L=[].map.call(t.rows,function(r){return [].map.call(r.cells,function(c){return c.innerText.replace(/\\s+/g,' ').trim()}).join('\\t')}).filter(function(l){return l.replace(/\\t/g,'').trim()});var x=L.join('\\n');var a=document.createElement('textarea');a.value=x;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();alert((L.length-1)+' pedidos copiados! Agora abra Pedidos em aberto e clique em Colar do painel.')})()`);
