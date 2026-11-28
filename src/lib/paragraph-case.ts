export function lowercaseUppercaseParagraphs(text: string): string {
  return text.split('\n').map(line => {
    const lower = line.toLocaleLowerCase('vi')
    return line !== lower && line === line.toLocaleUpperCase('vi') ? lower : line
  }).join('\n')
}
