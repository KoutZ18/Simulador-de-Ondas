export function ensureXlsxLoaded() {
  if (!window.XLSX) {
    throw new Error("Biblioteca XLSX nao carregada.");
  }
  return window.XLSX;
}

function readArrayBuffer(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => resolve(event.target.result);
    reader.onerror = () => reject(new Error("Falha ao ler o arquivo."));
    reader.readAsArrayBuffer(file);
  });
}

export async function readFirstSheetMatrix(file) {
  const XLSX = ensureXlsxLoaded();
  const buffer = await readArrayBuffer(file);
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  return XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: "" });
}
