import { marked, Marked, type Tokens } from "marked";

// Configure marked for consistent output
marked.setOptions({
  gfm: true,
  breaks: true,
});

/**
 * The editor's own markdown dialect. Task lists (`- [ ] item`) are written the
 * way TipTap's TaskList/TaskItem parse them (`ul[data-type="taskList"]`,
 * `li[data-type="taskItem"][data-checked]`). marked's default
 * `<li><input type="checkbox">` is not something the editor understands: it
 * dropped the box, so a note written in markdown (by an agent, an MCP key or a
 * template) lost every checkbox the first time it was opened and saved.
 *
 * A separate instance, so the chat and review renderers, which share the
 * global `marked`, are unaffected.
 */
const editorMarked = new Marked({ gfm: true, breaks: true });
editorMarked.use({
  renderer: {
    // Reached only in a list mixing tasks and plain bullets (an all-task list
    // drops the checkbox token below). The editor cannot hold a task item in a
    // bullet list, so the state is kept as text rather than lost.
    checkbox({ checked }: Tokens.Checkbox) {
      return checked ? "[x] " : "[ ] ";
    },
    list(token: Tokens.List) {
      if (token.items.length === 0 || !token.items.every((item) => item.task)) return false;
      const items = token.items
        .map((item) => {
          const tokens = item.tokens.filter((t) => t.type !== "checkbox");
          let body = String(this.parser.parse(tokens)).trim();
          // A task item's first child must be a paragraph.
          if (!/^<p[\s>]/.test(body)) {
            const block = body.search(/<(ul|ol|p|pre|blockquote|h[1-6]|table|div)[\s>]/);
            const inline = block === -1 ? body : body.slice(0, block);
            body = `<p>${inline.trim()}</p>${block === -1 ? "" : body.slice(block)}`;
          }
          return `<li data-type="taskItem" data-checked="${item.checked ? "true" : "false"}">${body}</li>\n`;
        })
        .join("");
      return `<ul data-type="taskList">\n${items}</ul>\n`;
    },
  },
});

// Check if content looks like Markdown (not HTML)
export function isMarkdown(content: string): boolean {
  if (!content) return false;

  // If it starts with HTML tags, it's likely HTML
  if (content.trim().startsWith("<") && !content.trim().startsWith("< ")) {
    return false;
  }

  // Common markdown patterns
  const markdownPatterns = [
    /^#{1,6}\s/m,           // Headers
    /^\s*[-*+]\s/m,         // Unordered lists
    /^\s*\d+\.\s/m,         // Ordered lists
    /\[.+\]\(.+\)/,         // Links
    /!\[.+\]\(.+\)/,        // Images
    /`[^`]+`/,              // Inline code
    /```[\s\S]*```/,        // Code blocks
    /^\s*>/m,               // Blockquotes
    /\*\*.+\*\*/,           // Bold
    /\*.+\*/,               // Italic
    /~~.+~~/,               // Strikethrough
    /^\s*\|.+\|.*\n\s*\|[-:| ]+\|/m, // Tables (header + separator row)
  ];

  return markdownPatterns.some(pattern => pattern.test(content));
}

// Convert markdown to HTML
export function markdownToHtml(content: string): string {
  if (!content) return "";

  // Parse markdown to HTML
  const html = editorMarked.parse(content, { async: false }) as string;
  return html;
}

// Smart convert: only converts if content looks like markdown
export function smartConvertToHtml(content: string): string {
  if (!content) return "";

  // If it's already HTML, return as-is
  if (!isMarkdown(content)) {
    return content;
  }

  return markdownToHtml(content);
}
