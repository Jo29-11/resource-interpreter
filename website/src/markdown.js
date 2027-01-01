// Turns a saved note into HTML. It covers only what the notes use: headings, lists, quotes, tables,
// bold, code and links. All text is escaped first, so nothing in a note can add its own HTML.

export const escape = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

// "links" maps names, such as a resource's, to an address. A note that mentions one links to it.
export function renderNote(markdown, links = new Map()) {
  const html = [];
  // Blocks are separated by blank lines, and a heading is always a block of its own.
  for (const block of String(markdown).replace(/\r/g, "").replace(/^(#{1,6} .*)$/gm, "\n$1\n").split(/\n{2,}/)) {
    const lines = block.split("\n").filter((line) => line.trim());
    if (!lines.length) continue;
    const heading = /^(#{1,6}) (.*)$/.exec(lines[0]);
    if (heading) {
      const level = heading[1].length === 1 ? 1 : 2;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (lines.every((line) => line.startsWith("- "))) {
      html.push(`<ul>${lines.map((line) => `<li>${inline(line.slice(2))}</li>`).join("")}</ul>`);
    } else if (/^\d+\. /.test(lines[0])) {
      // A line without a number goes on with the one before.
      const steps = lines.join("\n").split(/\n(?=\d+\. )/);
      html.push(`<ol>${steps.map((step) => `<li>${inline(step.replace(/^\d+\. /, "").replace(/\s*\n\s*/g, " "))}</li>`).join("")}</ol>`);
    } else if (lines.every((line) => line.startsWith(">"))) {
      html.push(`<blockquote>${inline(lines.map((line) => line.slice(1).trim()).join(" "))}</blockquote>`);
    } else if (lines.length > 1 && lines[0].startsWith("|") && /^[|\s:-]+$/.test(lines[1])) {
      html.push(table(lines));
    } else {
      html.push(`<p>${inline(lines.join(" "))}</p>`);
    }
  }
  return linked(html.join("\n"), links);
}

// Only text between tags is changed, never a tag, a character reference, code or an existing link.
function linked(html, links) {
  if (!links.size) return html;
  const addresses = new Map([...links].map(([name, address]) => [escape(name).toLowerCase(), address]));
  // Longest first, so that "Playwright MCP" wins over "Playwright".
  const names = [...addresses.keys()].sort((a, b) => b.length - a.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const mention = new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return html
    .split(/(<a [^>]*>.*?<\/a>|<code>.*?<\/code>|<[^>]+>|&#\d+;)/)
    .map((part, index) => (index % 2 ? part : part.replace(mention, (found) => `<a href="${escape(addresses.get(found.toLowerCase()))}">${found}</a>`)))
    .join("");
}

// Each row becomes a small block, because a wide table is hard to read on a phone.
function table([header, , ...rows]) {
  const names = cells(header);
  const entries = rows.map((row) => {
    const [first, ...others] = cells(row);
    const details = others.map((value, index) => `<dt>${inline(names[index + 1] ?? "")}</dt><dd>${inline(value)}</dd>`);
    return `<section class="row"><h3>${inline(first)}</h3><dl>${details.join("")}</dl></section>`;
  });
  return entries.join("");
}

export function cells(row) {
  return row.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((cell) => cell.trim().replaceAll("\\|", "|"));
}

function inline(text) {
  // Code and links are taken out first, so the other rules can't change what is inside them.
  return text
    .split(/(`[^`]+`|https:\/\/[^\s<>()[\]]+)/)
    .map((part, index) => {
      if (index % 2 === 0) {
        return escape(part)
          .replace(/\[\[([^[\]]+)\]\]/g, "$1")
          .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      }
      if (part.startsWith("`")) return `<code>${escape(part.slice(1, -1))}</code>`;
      const [, address, after] = /^(.*?)([.,;:!?]*)$/.exec(part);
      return `<a href="${escape(address)}" rel="noreferrer">${escape(address)}</a>${after}`;
    })
    .join("");
}
