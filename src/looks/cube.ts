/** A 3D colour table. `data` holds RGB triples; red changes fastest, then green, then blue. */
export interface Cube {
  title: string;
  size: number;
  data: Float32Array;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
}

const MAX_SIZE = 65;

/** Reads a .cube file. Throws an Error whose message can be shown to the user. */
export function parseCube(text: string): Cube {
  let title = '';
  let size = 0;
  let count = 0;
  let data = new Float32Array(0);
  let domainMin: Cube['domainMin'] = [0, 0, 0];
  let domainMax: Cube['domainMax'] = [1, 1, 1];

  const triple = (parts: string[], line: number): [number, number, number] => {
    const v = parts.map(Number);
    if (v.length !== 3 || !v.every(Number.isFinite)) throw new Error(`Line ${line} of the .cube file is not valid.`);
    return v as [number, number, number];
  };

  for (const [i, raw] of text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/).entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const [key = '', ...rest] = line.split(/\s+/);
    if (key === 'TITLE') title = line.slice(5).trim().replace(/^"|"$/g, '');
    else if (key === 'LUT_1D_SIZE') throw new Error('This is a 1D LUT. Choose a 3D .cube file.');
    else if (key === 'LUT_3D_SIZE') {
      size = Number(rest[0]);
      if (!Number.isInteger(size) || size < 2 || size > MAX_SIZE)
        throw new Error(`The LUT size must be between 2 and ${MAX_SIZE}.`);
      data = new Float32Array(size ** 3 * 3);
    } else if (key === 'DOMAIN_MIN') domainMin = triple(rest, i + 1);
    else if (key === 'DOMAIN_MAX') domainMax = triple(rest, i + 1);
    else if (/^[-+.\d]/.test(key)) {
      if (!size) throw new Error('This file is not a 3D .cube file.');
      if (count >= data.length) throw new Error('The .cube file has more colours than its size allows.');
      data.set(triple([key, ...rest], i + 1), count);
      count += 3;
    }
  }
  if (!size) throw new Error('This file is not a 3D .cube file.');
  if (count !== data.length) throw new Error(`The .cube file has ${count / 3} colours, but needs ${size ** 3}.`);
  if (domainMin.some((v, i) => v >= domainMax[i]!)) throw new Error('The colour range in the .cube file is not valid.');
  return { title, size, data, domainMin, domainMax };
}
