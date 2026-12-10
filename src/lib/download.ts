// A spreadsheet runs any cell that starts with = + - @, so such cells are prefixed with an apostrophe.
export const csvCell = (value: string | number | null | undefined): string =>
  `"${(/^[=+\-@\t\r]/.test(String(value ?? '')) ? `'${value}` : String(value ?? '')).replace(/"/g, '""')}"`;

export function downloadCsv(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Revoking straight after click() can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
