/** The value of a sum typed into a number field, such as "1920/2" or "(2+0.5)*3". NaN when it isn't one. */
export function calculate(text: string): number {
  const tokens = text.replace(/\s+/g, '').match(/\d+\.?\d*|\.\d+|[-+*/()]|./g) ?? [];
  let i = 0;

  const value = (): number => {
    const token = tokens[i++];
    if (token === '-') return -value();
    if (token === '+') return value();
    if (token === '(') {
      const inside = sum();
      return tokens[i++] === ')' ? inside : NaN;
    }
    return token && /^[\d.]+$/.test(token) ? Number(token) : NaN;
  };
  const product = (): number => {
    let v = value();
    while (tokens[i] === '*' || tokens[i] === '/') v = tokens[i++] === '*' ? v * value() : v / value();
    return v;
  };
  const sum = (): number => {
    let v = product();
    while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + product() : v - product();
    return v;
  };

  const v = sum();
  return i === tokens.length ? v : NaN;
}
