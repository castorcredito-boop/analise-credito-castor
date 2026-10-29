/** Lê o texto copiado da tabela do painel com separação por colunas estruturadas. */
export function parseColado(texto: string): Pendencia[] {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim());
  if (linhas.length < 2) return [];

  const sep = texto.includes("\t") ? "\t" : ";";
  const iCab = acharCabecalho(linhas, sep);
  const cab = linhas[iCab]!.split(sep).map(norm);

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

  const marca = cab.indexOf("marca");

  // Cópia normal do site: se alguma célula veio com quebra de linha, junta de volta na linha do pedido
  let dados = linhas.slice(iCab + 1);
  if (sep === "\t" && cab[0] === "#") {
    const juntas: string[] = [];
    for (const l of dados) {
      if (juntas.length === 0 || /^\s*\d+\t/.test(l)) juntas.push(l);
      else juntas[juntas.length - 1] += " " + l.trim();
    }
    dados = juntas;
  }

  return dados
    .map((l) => {
      const c = l.split(sep);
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
        pagamento: [g("pagamento"), marca >= 0 ? (c[marca] ?? "").trim() : ""].filter(Boolean).join(" "),
        vendedor: g("vendedor"),
        valor: g("valor"),
      };
    })
    // Remove cabeçalhos repetidos/linhas inválidas
    .filter((p) => norm(p.pedido) !== "pedido" && norm(p.empresa) !== "emp" && (p.pedido || p.codigo));
}
