/** CSS family name for a library font: its library id, quoted when it isn't a plain identifier. */
export const fontFamily = (id: string) => (/^[A-Za-z][A-Za-z0-9_-]*$/.test(id) ? id : JSON.stringify(id));
