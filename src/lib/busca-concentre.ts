diff --git a/src/components/layout/AppNav.tsx b/src/components/layout/AppNav.tsx
index 172eddb..418925e 100644
--- a/src/components/layout/AppNav.tsx
+++ b/src/components/layout/AppNav.tsx
@@ -1,5 +1,5 @@
 import { Link } from "@tanstack/react-router";
-import { BarChart3, Building2, ClipboardList, Home, KanbanSquare, Mail } from "lucide-react";
+import { BarChart3, Building2, ClipboardList, Home, KanbanSquare, Mail, Search } from "lucide-react";
 
 export const ABAS = [
   { to: "/inicio", label: "Início", icon: Home },
@@ -8,6 +8,7 @@ export const ABAS = [
   { to: "/cnpjs", label: "CNPJs", icon: Building2 },
   { to: "/informacoes-comerciais", label: "Informações comerciais", icon: Mail },
   { to: "/pendencias", label: "Pedidos em aberto", icon: ClipboardList },
+  { to: "/buscar-concentre", label: "Buscar Concentre", icon: Search },
 ] as const;
 
 /** Menu de abas fixo no topo de todas as páginas que exigem login. */
diff --git a/src/lib/busca-concentre.ts b/src/lib/busca-concentre.ts
new file mode 100644
index 0000000..d478880
--- /dev/null
+++ b/src/lib/busca-concentre.ts
@@ -0,0 +1,110 @@
+/** Busca de consultas Serasa pelo CPF/CNPJ, a partir do indice.csv gerado pelo Power Automate. */
+
+/** Caminho do índice na máquina da analista (exibido e usado pelo botão "Carregar padrão"). */
+export const CAMINHO_PADRAO = "F:\\Power Automate\\Proc 01 - Analise Serasa\\indice.csv";
+
+export type LinhaIndice = { cnpj: string; data: string; arquivo: string };
+
+/** Lê o CSV aceitando vírgula ou ponto e vírgula (depende da configuração regional do Windows). */
+export function parseCSV(text: string): string[][] {
+  text = text.replace(/^\uFEFF/, "");
+  const firstLine = text.split(/\r?\n/)[0] || "";
+  const delim = firstLine.includes(";") ? ";" : ",";
+  const table: string[][] = [];
+  let row: string[] = [];
+  let field = "";
+  let inQuotes = false;
+  for (let i = 0; i < text.length; i++) {
+    const c = text[i];
+    if (inQuotes) {
+      if (c === '"' && text[i + 1] === '"') {
+        field += '"';
+        i++;
+      } else if (c === '"') inQuotes = false;
+      else field += c;
+    } else if (c === '"') {
+      inQuotes = true;
+    } else if (c === delim) {
+      row.push(field);
+      field = "";
+    } else if (c === "\n" || c === "\r") {
+      if (c === "\r" && text[i + 1] === "\n") i++;
+      row.push(field);
+      field = "";
+      if (row.length > 1 || row[0] !== "") table.push(row);
+      row = [];
+    } else {
+      field += c;
+    }
+  }
+  if (field !== "" || row.length) {
+    row.push(field);
+    table.push(row);
+  }
+  return table;
+}
+
+export function loadRows(table: string[][]): LinhaIndice[] {
+  const headers = table[0].map((h) => h.trim().toLowerCase());
+  const iCnpj = headers.indexOf("cnpj");
+  const iData = headers.indexOf("data");
+  const iArq = headers.indexOf("arquivo");
+  if (iCnpj < 0 || iArq < 0) throw new Error("Colunas CNPJ e Arquivo não encontradas.");
+  return table
+    .slice(1)
+    .map((r) => ({
+      cnpj: (r[iCnpj] || "").replace(/\D/g, ""),
+      data: r[iData] || "",
+      arquivo: r[iArq] || "",
+    }))
+    .filter((r) => r.cnpj);
+}
+
+/** "F:\Power Automate\..." -> "file:///F:/Power%20Automate/..." */
+export function toFileUrl(path: string): string {
+  let p = path.replace(/\\/g, "/");
+  if (/^[A-Za-z]:\//.test(p)) p = "/" + p;
+  return "file://" + encodeURI(p).replace(/#/g, "%23").replace(/\?/g, "%3F");
+}
+
+/** "04-12-2026" -> "20261204", para ordenar do mais recente ao mais antigo. */
+export function sortKey(data: string): string {
+  const m = data.match(/^(\d{2})-(\d{2})-(\d{4})$/);
+  return m ? `${m[3]}${m[2]}${m[1]}` : data;
+}
+
+/** Máscara: até 11 dígitos = CPF; acima disso = CNPJ. */
+export function maskDoc(d: string): string {
+  d = d.slice(0, 14);
+  if (d.length <= 11) {
+    return d
+      .replace(/^(\d{3})(\d)/, "$1.$2")
+      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
+      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
+  }
+  return d
+    .replace(/^(\d{2})(\d)/, "$1.$2")
+    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
+    .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3/$4")
+    .replace(/^(\d{2})\.(\d{3})\.(\d{3})\/(\d{4})(\d)/, "$1.$2.$3/$4-$5");
+}
+
+/**
+ * Chave no índice (15 dígitos):
+ *  CNPJ (14) -> zero no início
+ *  CPF  (11) -> 0000 antes dos 2 últimos dígitos
+ */
+export function chaveBusca(d: string): string | null {
+  if (d.length === 14) return "0" + d;
+  if (d.length === 11) return d.slice(0, 9) + "0000" + d.slice(9);
+  if (d.length === 15) return d;
+  return null;
+}
+
+export function buscarConsultas(rows: LinhaIndice[], digits: string): LinhaIndice[] {
+  const alvo = chaveBusca(digits);
+  if (!alvo) return [];
+  return rows
+    .filter((r) => r.cnpj === alvo || (digits.length === 11 && r.cnpj === digits))
+    .sort((a, b) => sortKey(b.data).localeCompare(sortKey(a.data)));
+}
diff --git a/src/routes/_authenticated/buscar-concentre.tsx b/src/routes/_authenticated/buscar-concentre.tsx
new file mode 100644
index 0000000..5799cd9
--- /dev/null
+++ b/src/routes/_authenticated/buscar-concentre.tsx
@@ -0,0 +1,248 @@
+import { createFileRoute } from "@tanstack/react-router";
+import { useRef, useState } from "react";
+import toast from "react-hot-toast";
+import { Copy, ExternalLink, FolderOpen, Search } from "lucide-react";
+import { PageHeader } from "@/components/layout/PageHeader";
+import { cn } from "@/lib/utils";
+import {
+  buscarConsultas,
+  CAMINHO_PADRAO,
+  loadRows,
+  maskDoc,
+  parseCSV,
+  toFileUrl,
+  type LinhaIndice,
+} from "@/lib/busca-concentre";
+
+export const Route = createFileRoute("/_authenticated/buscar-concentre")({
+  head: () => ({
+    meta: [
+      { title: "Buscar Concentre — Análise de Crédito" },
+      { name: "description", content: "Buscar consultas Serasa pelo CPF ou CNPJ." },
+    ],
+  }),
+  component: BuscarConcentrePage,
+});
+
+/* ---- Guarda o "atalho" do arquivo no navegador (IndexedDB), para o botão reabrir sem perguntar. ---- */
+const DB_NAME = "busca-concentre";
+const STORE = "handles";
+const KEY = "indice";
+
+function abrirDb(): Promise<IDBDatabase> {
+  return new Promise((resolve, reject) => {
+    const req = indexedDB.open(DB_NAME, 1);
+    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
+    req.onsuccess = () => resolve(req.result);
+    req.onerror = () => reject(req.error);
+  });
+}
+async function lerHandle(): Promise<FileSystemFileHandle | null> {
+  const db = await abrirDb();
+  return new Promise((resolve, reject) => {
+    const req = db.transaction(STORE).objectStore(STORE).get(KEY);
+    req.onsuccess = () => resolve((req.result as FileSystemFileHandle) ?? null);
+    req.onerror = () => reject(req.error);
+  });
+}
+async function salvarHandle(handle: FileSystemFileHandle): Promise<void> {
+  const db = await abrirDb();
+  return new Promise((resolve, reject) => {
+    const tx = db.transaction(STORE, "readwrite");
+    tx.objectStore(STORE).put(handle, KEY);
+    tx.oncomplete = () => resolve();
+    tx.onerror = () => reject(tx.error);
+  });
+}
+
+function BuscarConcentrePage() {
+  const [rows, setRows] = useState<LinhaIndice[] | null>(null);
+  const [nomeArquivo, setNomeArquivo] = useState("");
+  const [carregando, setCarregando] = useState(false);
+  const [doc, setDoc] = useState("");
+  const inputRef = useRef<HTMLInputElement>(null);
+
+  const suportaAcessoArquivo = typeof window !== "undefined" && "showOpenFilePicker" in window;
+
+  function aplicarTexto(texto: string, nome: string) {
+    try {
+      setRows(loadRows(parseCSV(texto)));
+      setNomeArquivo(nome);
+      toast.success("Índice carregado.");
+    } catch (err) {
+      setRows(null);
+      toast.error(err instanceof Error ? err.message : "Erro ao ler o índice.");
+    }
+  }
+
+  async function lerDeHandle(handle: FileSystemFileHandle) {
+    const file = await handle.getFile();
+    aplicarTexto(await file.text(), file.name);
+  }
+
+  /** "Carregar padrão": usa o arquivo salvo; na primeira vez, pede para localizar o indice.csv. */
+  async function carregarPadrao() {
+    if (!suportaAcessoArquivo) {
+      inputRef.current?.click();
+      return;
+    }
+    setCarregando(true);
+    try {
+      const salvo = await lerHandle().catch(() => null);
+      if (salvo) {
+        let permissao = await salvo.queryPermission({ mode: "read" });
+        if (permissao !== "granted") permissao = await salvo.requestPermission({ mode: "read" });
+        if (permissao === "granted") {
+          await lerDeHandle(salvo);
+          return;
+        }
+      }
+      // Primeira vez (ou permissão negada): o navegador exige que a analista localize o arquivo uma vez.
+      const [handle] = await (window as unknown as {
+        showOpenFilePicker: (o: object) => Promise<FileSystemFileHandle[]>;
+      }).showOpenFilePicker({
+        multiple: false,
+        startIn: "documents",
+        types: [{ description: "Índice CSV", accept: { "text/csv": [".csv"] } }],
+      });
+      await salvarHandle(handle).catch(() => {});
+      await lerDeHandle(handle);
+    } catch (err) {
+      // Cancelar a janela de seleção não é erro.
+      if (!(err instanceof DOMException && err.name === "AbortError")) {
+        toast.error("Não foi possível abrir o índice.");
+      }
+    } finally {
+      setCarregando(false);
+    }
+  }
+
+  async function lerInput(file: File | undefined) {
+    if (!file) return;
+    aplicarTexto(await file.text(), file.name);
+  }
+
+  const digits = doc.replace(/\D/g, "").slice(0, 14);
+  const resultados = rows && digits ? buscarConsultas(rows, digits) : [];
+  const alvoValido = digits.length === 11 || digits.length === 14;
+
+  return (
+    <>
+      <PageHeader titulo="Buscar Concentre" />
+      <main className="mx-auto w-full max-w-3xl space-y-4 p-4">
+        <section className="rounded-xl border bg-card p-5">
+          <h2 className="mb-2 text-sm font-semibold">1. Índice de consultas (indice.csv)</h2>
+          <p className="mb-3 break-all text-xs text-muted-foreground">{CAMINHO_PADRAO}</p>
+          <div className="flex flex-wrap items-center gap-2">
+            <button
+              type="button"
+              onClick={carregarPadrao}
+              disabled={carregando}
+              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50"
+            >
+              <FolderOpen className="h-4 w-4" />
+              {carregando ? "Carregando…" : "Carregar padrão"}
+            </button>
+            {!suportaAcessoArquivo && (
+              <span className="text-xs text-muted-foreground">
+                Seu navegador não permite carregar automaticamente: escolha o arquivo.
+              </span>
+            )}
+            <input
+              ref={inputRef}
+              type="file"
+              accept=".csv"
+              className="hidden"
+              onChange={(e) => lerInput(e.target.files?.[0])}
+            />
+          </div>
+          <p className="mt-3 text-xs text-muted-foreground">
+            {rows
+              ? `Índice carregado: ${rows.length} consultas (${nomeArquivo}).`
+              : "Nenhum índice carregado. Clique em \"Carregar padrão\"."}
+          </p>
+        </section>
+
+        <section className="rounded-xl border bg-card p-5">
+          <h2 className="mb-2 text-sm font-semibold">2. CPF ou CNPJ</h2>
+          <div className="relative">
+            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
+            <input
+              type="text"
+              inputMode="numeric"
+              autoComplete="off"
+              maxLength={18}
+              disabled={!rows}
+              value={doc}
+              onChange={(e) => setDoc(maskDoc(e.target.value.replace(/\D/g, "").slice(0, 14)))}
+              placeholder="CPF: 000.000.000-00  ou  CNPJ: 00.000.000/0000-00"
+              className="w-full rounded-md border bg-background py-2.5 pl-9 pr-3 text-base outline-none focus:ring-2 focus:ring-primary disabled:opacity-50"
+            />
+          </div>
+
+          <div className="mt-3 space-y-2">
+            {rows && digits && !alvoValido && (
+              <p className="py-2 text-center text-sm text-muted-foreground">
+                Continue digitando o CPF (11 dígitos) ou o CNPJ (14 dígitos).
+              </p>
+            )}
+            {rows && alvoValido && resultados.length === 0 && (
+              <p className="py-2 text-center text-sm text-muted-foreground">
+                Nenhuma consulta encontrada para este documento.
+              </p>
+            )}
+            {resultados.map((r, idx) => (
+              <div key={`${r.arquivo}-${idx}`}>
+                {idx === 1 && (
+                  <p className="mb-1 mt-3 text-xs text-muted-foreground">Consultas anteriores</p>
+                )}
+                <div
+                  className={cn(
+                    "flex items-center justify-between gap-3 rounded-lg border p-3",
+                    idx === 0 && "border-2 border-primary bg-primary/5",
+                  )}
+                >
+                  <div className="min-w-0">
+                    <div className="flex items-center gap-2">
+                      <span className="font-semibold">Consulta de {r.data}</span>
+                      {idx === 0 && (
+                        <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold uppercase text-primary-foreground">
+                          Mais recente
+                        </span>
+                      )}
+                    </div>
+                    <p className="mt-0.5 break-all text-xs text-muted-foreground">{r.arquivo}</p>
+                  </div>
+                  <div className="flex shrink-0 gap-2">
+                    <a
+                      href={toFileUrl(r.arquivo)}
+                      target="_blank"
+                      rel="noreferrer"
+                      className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90"
+                    >
+                      <ExternalLink className="h-3.5 w-3.5" />
+                      Abrir
+                    </a>
+                    <button
+                      type="button"
+                      onClick={() =>
+                        navigator.clipboard
+                          .writeText(r.arquivo)
+                          .then(() => toast.success("Caminho copiado."))
+                          .catch(() => toast.error("Não foi possível copiar."))
+                      }
+                      className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
+                    >
+                      <Copy className="h-3.5 w-3.5" />
+                      Copiar caminho
+                    </button>
+                  </div>
+                </div>
+              </div>
+            ))}
+          </div>
+        </section>
+      </main>
+    </>
+  );
+}
