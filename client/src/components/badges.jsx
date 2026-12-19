const STATUS_LABELS = {
  open: 'Open',
  in_progress: 'In progress',
  review: 'In review',
  resolved: 'Resolved',
  closed: 'Closed',
};

const PRIORITY_LABELS = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export function statusLabel(status) {
  return STATUS_LABELS[status] || status;
}

export function priorityLabel(priority) {
  return PRIORITY_LABELS[priority] || priority;
}

export function StatusBadge({ status }) {
  return <span className={`badge badge--status-${status}`}>{statusLabel(status)}</span>;
}

export function PriorityBadge({ priority }) {
  return <span className={`badge badge--priority-${priority}`}>{priorityLabel(priority)}</span>;
}
