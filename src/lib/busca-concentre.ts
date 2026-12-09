/** Busca de consultas Serasa pelo CPF/CNPJ, a partir do indice.csv gerado pelo Power Automate. */

/** Caminho do índice na máquina da analista (exibido e usado pelo botão "Carregar padrão"). */
export const CAMINHO_PADRAO = "F:\\Power Automate\\Proc 01 - Analise Serasa\\indice.csv";

export type LinhaIndice = { cnpj: string; data: string; arquivo: string };

/** Lê o CSV aceitando vírgula ou ponto e vírgula (depende da configuração regional do Windows). */
export function parseCSV(text: string): string[][] {
  text = text.replace(/^\uFEFF/, "");
  const firstLine = text.split(/\r?\n/)[0] || "";
  const delim = firstLine.includes(";") ? ";" : ",";
  const table: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") table.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length) {
    row.push(field);
    table.push(row);
  }
  return table;
}

export function loadRows(table: string[][]): LinhaIndice[] {
  const headers = table[0].map((h) => h.trim().toLowerCase());
  const iCnpj = headers.indexOf("cnpj");
  const iData = headers.indexOf("data");
  const iArq = headers.indexOf("arquivo");
  if (iCnpj < 0 || iArq < 0) throw new Error("Colunas CNPJ e Arquivo não encontradas.");
  return table
    .slice(1)
    .map((r) => ({
      cnpj: (r[iCnpj] || "").replace(/\D/g, ""),
      data: r[iData] || "",
      arquivo: r[iArq] || "",
    }))
    .filter((r) => r.cnpj);
}

/** "F:\Power Automate\..." -> "file:///F:/Power%20Automate/..." */
export function toFileUrl(path: string): string {
  let p = path.replace(/\\/g, "/");
  if (/^[A-Za-z]:\//.test(p)) p = "/" + p;
  return "file://" + encodeURI(p).replace(/#/g, "%23").replace(/\?/g, "%3F");
}

/** "04-12-2026" -> "20261204", para ordenar do mais recente ao mais antigo. */
export function sortKey(data: string): string {
  const m = data.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return m ? `${m[3]}${m[2]}${m[1]}` : data;
}

/** Máscara: até 11 dígitos = CPF; acima disso = CNPJ. */
export function maskDoc(d: string): string {
  d = d.slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3/$4")
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})\/(\d{4})(\d)/, "$1.$2.$3/$4-$5");
}

/**
 * Chave no índice (15 dígitos):
 *  CNPJ (14) -> zero no início
 *  CPF  (11) -> 0000 antes dos 2 últimos dígitos
 */
export function chaveBusca(d: string): string | null {
  if (d.length === 14) return "0" + d;
  if (d.length === 11) return d.slice(0, 9) + "0000" + d.slice(9);
  if (d.length === 15) return d;
  return null;
}

export function buscarConsultas(rows: LinhaIndice[], digits: string): LinhaIndice[] {
  const alvo = chaveBusca(digits);
  if (!alvo) return [];
  return rows
    .filter((r) => r.cnpj === alvo || (digits.length === 11 && r.cnpj === digits))
    .sort((a, b) => sortKey(b.data).localeCompare(sortKey(a.data)));
}
