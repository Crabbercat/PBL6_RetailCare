const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'medium', timeStyle: 'short',
});

// LocalDateTime from the services is UTC. Keep explicit offsets and calendar dates intact.
export function accountTime(value?: string | null) {
  if (!value) return '—';
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return value;
  const iso = value.trim().replace(' ', 'T');
  const date = new Date(/(?:Z|[+-]\d\d:?\d\d)$/i.test(iso) ? iso : iso + 'Z');
  return Number.isNaN(date.getTime()) ? value : formatter.format(date) + ' (GMT+7)';
}
