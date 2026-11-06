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

/**
 * Ordem de exibição na tela:
 * # | Empresa | Motivo | Código | Razão social | Pedido | Condição de pagamento | Dias em aberto | Vendedor | [botão e-mail]
 */
export const ORDEM_COLUNAS: { chave: string; titulo: string }[] = [
  { chave: "indice", titulo: "#" },
  { chave: "empresa", titulo: "Empresa" },
  { chave: "motivo", titulo: "Motivo" },
  { chave: "codigo", titulo: "Código" },
  { chave: "cliente", titulo: "Razão social" },
  { chave: "pedido", titulo: "Pedido" },
  { chave: "pagamento", titulo: "Condição de pagamento" },
  { chave: "dias", titulo: "Dias em aberto" },
  { chave: "vendedor", titulo: "Vendedor" },
];

/** Mapeamento das colunas conforme a estrutura do painel Castor (cada coluna é usada uma única vez) */
const CAMPOS: [keyof Pendencia, RegExp][] = [
  ["empresa", /^emp(resa)?\.?$/],
  ["pedido", /^ped(ido)?\.?$/],
  ["motivo", /^mot(ivo)?\.?$/],
  ["pagamento", /cond\.?\s*pgto|pagamento|condicao/],
  ["codigo", /^(cod(igo)?\.?(\s*cliente)?|cliente)$/],
  ["cliente", /nome\s*cliente|razao|^nome$/],
  ["vendedor", /^vend(edor)?\.?$/],
  ["emissao", /^data$|^dt$|emissao/],
  ["valor", /^valor$|^vlr$/],
];

/** Posições padrão (usadas só se o cabeçalho não for encontrado) */
const FALLBACK: Record<keyof Pendencia, number> = {
  empresa: 0,
  pedido: 1,
  motivo: 2,
  pagamento: 3,
  codigo: 4,
  cliente: 5,
  valor: 7,
  vendedor: 8,
  emissao: 9,
};

const RE_DATA = /(\d{1,2}\/\d{1,2}\/(?:\d{4}|\d{2}))/;

export function parseData(s: string): Date | null {
  const m = s.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!m) return null;
  const ano = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return new Date(ano, Number(m[2]!) - 1, Number(m[1]!));
}

/** Converte o HTML copiado do site (Ctrl+C na tabela) no mesmo texto que o bookmarklet gerava. */
export function htmlParaTexto(html: string): string | null {
  if (typeof DOMParser === "undefined") return null;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const tabelas = Array.from(doc.querySelectorAll("table"));
  if (!tabelas.length) return null;
  const t = tabelas.sort((a, b) => b.rows.length - a.rows.length)[0]!;
  if (t.rows.length < 2) return null;
  const linhas = Array.from(t.rows)
    .map((r) =>
      Array.from(r.cells)
        .map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim())
        .join("\t"),
    )
    .filter((l) => l.replace(/\t/g, "").trim());
  return linhas.length >= 2 ? linhas.join("\n") : null;
}

/**
 * Junta os pedaços da Cond Pgto quebrada pelo painel ("ORDEM DE P" + "AGAMENTO", "30/60 - 2%" + "FINANC").
 * O painel corta o texto a cada 10 letras: cola sem espaço quando o corte caiu no meio de uma palavra
 * ou número e com espaço quando caiu depois de "-" ou "%".
 */
export function juntarCondicao(partes: string[]): string {
  let r = "";
  for (const bruta of partes) {
    const p = bruta.replace(/\s+/g, " ").trim();
    if (!p) continue;
    if (!r) r = p;
    else r += /[A-Za-z0-9/,.]$/.test(r) && /^[A-Za-z0-9/,.%]/.test(p) ? p : ` ${p}`;
  }
  return r;
}

/**
 * Texto colado "sem formatação" da Aprovação de Cadastros: cada pedido vem em várias linhas
 * (# Emp Pedido Mot e o começo da Cond Pgto; o resto da Cond Pgto; Cliente em diante) e às vezes
 * com "Liberar no Logix" solto depois. Remonta um pedido por linha, separado por tab.
 * Se o texto não estiver nesse formato, devolve como veio.
 */
function religarSemFormatacao(texto: string): string {
  const linhas = texto.split(/\r?\n/);
  const iCab = linhas.findIndex((l) => {
    const c = l.split("\t").map(norm);
    return c.some((x) => /^ped(ido)?\.?$/.test(x)) && c.some((x) => /cond\.?\s*pgto/.test(x));
  });
  if (iCab < 0) return texto;
  const cab = linhas[iCab]!.split("\t").map(norm);
  const iCond = cab.findIndex((x) => /cond\.?\s*pgto/.test(x));
  const total = cab.length;

  const saida = [linhas[iCab]!];
  let inicio: string[] | null = null;
  let partes: string[] = [];
  let mudou = false;
  for (const l of linhas.slice(iCab + 1)) {
    const c = l.split("\t");
    if (inicio) {
      if (c.length === 1) { partes.push(l); continue; } // continuação da Cond Pgto
      const row = [...inicio, juntarCondicao(partes), ...c];
      while (row.length < total) row.push(""); // completa as colunas vazias (ex.: antes de "Liberar no Logix")
      saida.push(row.join("\t"));
      inicio = null; mudou = true;
      continue;
    }
    // Começo de pedido quebrado: termina na Cond Pgto (# Emp Pedido Mot Cond)
    if (c.length === iCond + 1 && c.length < total && /^\s*\d+\s*$/.test(c[0] ?? "")) {
      inicio = c.slice(0, iCond);
      partes = [c[iCond]!];
      continue;
    }
    if (c.length > 1) saida.push(l); // linha inteira normal; o resto ("Liberar no Logix") é descartado
  }
  return mudou ? saida.join("\n") : texto;
}

/** Separa em linhas/células e religa linhas quebradas (células com quebra de linha dentro). */
function montarLinhas(texto: string, sep: string): string[][] {
  const brutas = religarSemFormatacao(texto)
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => l.split(sep).map((c) => c.replace(/\s+/g, " ").trim()));

  // Nº esperado de colunas = valor mais frequente entre as linhas
  const freq = new Map<number, number>();
  brutas.forEach((r) => r.length > 1 && freq.set(r.length, (freq.get(r.length) ?? 0) + 1));
  let N = 0, melhor = 0;
  freq.forEach((qtd, tam) => { if (qtd > melhor) { melhor = qtd; N = tam; } });
  if (!N) return brutas;

  const juntas: string[][] = [];
  let buf: string[] | null = null;
  for (const r of brutas) {
    if (!buf) buf = [...r];
    else {
      buf[buf.length - 1] = `${buf[buf.length - 1]} ${r[0] ?? ""}`.trim();
      buf.push(...r.slice(1));
    }
    if (buf.length >= N) { juntas.push(buf); buf = null; }
  }
  if (buf) juntas.push(buf);
  return juntas;
}

/** Localiza a linha de cabeçalho real (Emp + Pedido) nas primeiras linhas coladas. */
function acharCabecalho(linhas: string[][]): number {
  const limite = Math.min(linhas.length, 6);
  for (let i = 0; i < limite; i++) {
    const cels = linhas[i]!.map(norm);
    const temPedido = cels.some((c) => /^ped(ido)?\.?$/.test(c));
    const temEmp = cels.some((c) => /^emp(resa)?\.?$/.test(c));
    if (temPedido && temEmp) return i;
  }
  return 0;
}

/** Lê o texto copiado da tabela do painel com separação por colunas estruturadas. */
export function parseColado(texto: string): Pendencia[] {
  const sep = texto.includes("\t") ? "\t" : ";";
  const linhas = montarLinhas(texto, sep);
  if (linhas.length < 2) return [];

  const iCab = acharCabecalho(linhas);
  const cab = linhas[iCab]!.map(norm);

  const idx: Partial<Record<keyof Pendencia, number>> = {};
  const usados = new Set<number>();

  const atribuir = (campo: keyof Pendencia, re: RegExp) => {
    const i = cab.findIndex((h, pos) => !usados.has(pos) && re.test(h));
    if (i >= 0) {
      idx[campo] = i;
      usados.add(i);
    }
  };

  for (const [campo, re] of CAMPOS) atribuir(campo, re);

  // Razão social: se não achou "nome cliente", tenta qualquer "cliente" ainda não usado
  if (idx.cliente === undefined) atribuir("cliente", /cliente/);

  // Fallbacks de segurança (somente para campos não encontrados e posições livres)
  (Object.keys(FALLBACK) as (keyof Pendencia)[]).forEach((campo) => {
    if (idx[campo] === undefined && !usados.has(FALLBACK[campo])) {
      idx[campo] = FALLBACK[campo];
      usados.add(FALLBACK[campo]);
    }
  });

  return linhas
    .slice(iCab + 1)
    .map((c) => {
      const g = (k: keyof Pendencia) => (idx[k] !== undefined ? (c[idx[k]!] ?? "").trim() : "");

      // Isola a data (aceita DD/MM/AA e DD/MM/AAAA, mesmo com horário junto)
      const matchData = g("emissao").match(RE_DATA);
      let emissao = matchData ? parseData(matchData[1]!) : null;

      // Segurança: se a coluna de data falhou, procura a data nas células da linha (de trás para frente)
      if (!emissao) {
        for (let i = c.length - 1; i >= 0; i--) {
          const m = (c[i] ?? "").match(RE_DATA);
          if (m) {
            emissao = parseData(m[1]!);
            break;
          }
        }
      }

      return {
        empresa: g("empresa"),
        codigo: g("codigo"),
        cliente: g("cliente"),
        pedido: g("pedido"),
        emissao,
        motivo: g("motivo") || "0",
        // A Marca (BLU, FRANQUEADA, E7/OP...) diz onde o cliente pode operar, não a condição do pedido: é ignorada
        pagamento: g("pagamento"),
        vendedor: g("vendedor"),
        valor: g("valor"),
      };
    })
    // Remove cabeçalhos repetidos/linhas inválidas
    .filter((p) => norm(p.pedido) !== "pedido" && norm(p.empresa) !== "emp" && (p.pedido || p.codigo));
}

/** Filtro da caixa de busca: pesquisa pela coluna Pedido. */
export function filtrarPorPedido<T extends { pedido: string }>(lista: T[], busca: string): T[] {
  const q = busca.trim();
  if (!q) return lista;
  return lista.filter((p) => p.pedido.includes(q));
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

type VendedorCadastro = { nome: string; email: string; nome_completo?: string | null };

const normNome = (s: string) => norm(s).replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

/**
 * Acha o vendedor cadastrado pelo nome que vem no painel de Pedidos em aberto, comparando com o
 * Nome completo do cadastro (sem acento e sem diferença de maiúsculas). Aceita o nome cortado
 * pelo painel ("JOAO CARLOS DA SIL"). Se não achar, tenta pelo primeiro nome, quando só um bate.
 */
export function acharVendedor<V extends VendedorCadastro>(nomePainel: string, vendedores: V[]): V | undefined {
  const n = normNome(nomePainel);
  if (!n) return undefined;
  const completos = vendedores.filter((v) => normNome(v.nome_completo ?? ""));
  const exato = completos.find((v) => normNome(v.nome_completo!) === n);
  if (exato) return exato;
  const parecidos = completos.filter((v) => {
    const c = normNome(v.nome_completo!);
    return (n.length >= 4 && c.startsWith(n)) || n.startsWith(`${c} `);
  });
  if (parecidos.length === 1) return parecidos[0];
  const primeiro = n.split(" ")[0]!;
  const peloNome = vendedores.filter((v) => normNome(v.nome) === primeiro || normNome(v.nome) === n);
  return peloNome.length === 1 ? peloNome[0] : undefined;
}

/** Nome curto para o "Bom dia, Eleandro": o Nome do cadastro ou, sem cadastro, o primeiro nome do painel. */
export function nomeCurto(nomePainel: string, vendedor?: { nome: string }) {
  const n = (vendedor?.nome || nomePainel).trim().split(/\s+/)[0] ?? "";
  return n ? n.charAt(0).toUpperCase() + n.slice(1).toLowerCase() : "";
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

/** nomeVendedor: o nome curto do vendedor (o Nome do cadastro). */
export function montarEmail(p: Pendencia, nomeVendedor: string, hoje = new Date()) {
  const h = hoje.getHours();
  const saud = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
  const primeiro = nomeVendedor.trim().split(/\s+/)[0] ?? "";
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
