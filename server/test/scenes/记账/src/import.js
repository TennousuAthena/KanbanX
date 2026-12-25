/** 读银行导出的 CSV，变成一笔一笔的账：{ date, desc, amount, category, who } */
export function importCsv(text) {
  const lines = text.trim().split('\n').slice(1);
  return lines.map((line) => {
    const [date, desc, amount, category, who] = line.split(',');
    return { date, desc, amount: parseInt(amount.replace('¥', ''), 10), category, who };
  });
}
