const colors = [
  ['#ede9fe', '#6231a7'], ['#dbeafe', '#1d4da6'], ['#ccfbf1', '#116556'],
  ['#ffe4e6', '#9f214d'], ['#ffedd5', '#954109'], ['#e0e7ff', '#4033a5'],
];

export function Avatar({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/u);
  const initials = [parts[0], parts.length > 1 ? parts.at(-1) : undefined]
    .map((part) => part ? Array.from(part)[0] : '').join('').toLocaleUpperCase('vi');
  const hash = Array.from(name).reduce((value, character) => (
    Math.imul(value, 31) + (character.codePointAt(0) ?? 0)
  ) >>> 0, 0);
  const [backgroundColor, color] = colors[hash % colors.length] ?? ['#e0e7ff', '#4033a5'];
  return <span className="avatar" style={{ backgroundColor, color }} aria-hidden="true">{initials}</span>;
}
