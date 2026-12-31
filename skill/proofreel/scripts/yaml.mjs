// Minimal YAML subset for proofreel feature maps: maps, lists, scalars.
// Not a general YAML implementation.

function stripComment(line) {
  let out = '';
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      out += ch;
      if (ch === quote && line[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      continue;
    }
    if (ch === '#') break;
    out += ch;
  }
  return out.replace(/\s+$/, '');
}

function parseScalar(raw) {
  const value = raw.trim();
  if (value === '' || value === '~' || value === 'null') return null;
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+$/.test(value)) return Number(value);
  if (/^-?\d+\.\d+$/.test(value)) return Number(value);
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    const inner = value.slice(1, -1);
    if (value.startsWith('"')) {
      return inner.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    return inner.replace(/''/g, "'");
  }
  if (value.startsWith('[') && value.endsWith(']')) {
    const inner = value.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((part) => parseScalar(part));
  }
  return value;
}

function indentOf(line) {
  const match = line.match(/^ */);
  return match ? match[0].length : 0;
}

export function parseYaml(text) {
  const lines = text.split(/\r?\n/).map(stripComment).filter((line) => line.trim() !== '');
  let index = 0;

  function parseBlock(minIndent) {
    if (index >= lines.length) return null;
    const first = lines[index];
    const indent = indentOf(first);
    if (indent < minIndent) return null;
    if (first.trim().startsWith('- ')) return parseList(indent);
    return parseMap(indent);
  }

  function parseList(indent) {
    const list = [];
    while (index < lines.length) {
      const line = lines[index];
      const current = indentOf(line);
      if (current < indent) break;
      if (current > indent) throw new Error(`unexpected indent: ${line}`);
      const trimmed = line.trim();
      if (!trimmed.startsWith('- ')) break;
      const rest = trimmed.slice(2);
      index += 1;
      if (rest === '') {
        list.push(parseBlock(indent + 1));
        continue;
      }
      if (rest.includes(': ') || rest.endsWith(':')) {
        const fake = `${' '.repeat(indent + 2)}${rest}`;
        lines.splice(index, 0, fake);
        list.push(parseMap(indent + 2));
        continue;
      }
      list.push(parseScalar(rest));
    }
    return list;
  }

  function parseMap(indent) {
    const map = {};
    while (index < lines.length) {
      const line = lines[index];
      const current = indentOf(line);
      if (current < indent) break;
      if (current > indent) throw new Error(`unexpected indent: ${line}`);
      const trimmed = line.trim();
      if (trimmed.startsWith('- ')) break;
      const colon = trimmed.indexOf(':');
      if (colon === -1) throw new Error(`expected key: ${line}`);
      const key = trimmed.slice(0, colon).trim();
      const rest = trimmed.slice(colon + 1).trim();
      index += 1;
      if (rest === '') map[key] = parseBlock(indent + 1);
      else map[key] = parseScalar(rest);
    }
    return map;
  }

  if (!lines.length) return {};
  return parseBlock(0);
}

function needsQuote(value) {
  if (value === '') return true;
  if (/^(true|false|null|~|-?\d+(\.\d+)?)$/.test(value)) return true;
  return /[:#{}[\],&*?|<>=!%@`'"\\]/.test(value) || /^\s|\s$/.test(value) || value.includes('\n');
}

function dumpScalar(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  const text = String(value);
  if (!needsQuote(text)) return text;
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

export function dumpYaml(value, indent = 0) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (!value.length) return `${pad}[]\n`;
    return value
      .map((item) => {
        if (item && typeof item === 'object') {
          const nested = dumpYaml(item, indent + 2).replace(/\n$/, '');
          const lines = nested.split('\n');
          const first = lines[0].slice(indent + 2);
          const rest = lines.slice(1).map((line) => `${pad}  ${line.slice(indent + 2)}`);
          return [`${pad}- ${first}`, ...rest].join('\n');
        }
        return `${pad}- ${dumpScalar(item)}`;
      })
      .join('\n') + '\n';
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    if (!keys.length) return `${pad}{}\n`;
    return keys
      .map((key) => {
        const item = value[key];
        if (item && typeof item === 'object') {
          const nested = dumpYaml(item, indent + 2);
          if (nested.trim() === '[]' || nested.trim() === '{}') return `${pad}${key}: ${nested.trim()}`;
          return `${pad}${key}:\n${nested.replace(/\n$/, '')}`;
        }
        return `${pad}${key}: ${dumpScalar(item)}`;
      })
      .join('\n') + '\n';
  }
  return `${pad}${dumpScalar(value)}\n`;
}

export function loadMapFile(file, fs, path) {
  const text = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.json')) return JSON.parse(text);
  return parseYaml(text);
}

export function saveMapFile(file, data, fs, path) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (file.endsWith('.json')) fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  else fs.writeFileSync(file, dumpYaml(data));
}
