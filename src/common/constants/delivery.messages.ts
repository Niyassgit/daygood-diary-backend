export const DELIVERY_MESSAGES = {
  DELIVERY_NOT_FOUND: 'Delivery not found',
  EMPTY_UPDATE_PAYLOAD: 'At least one field (status or notes) must be provided',
  DELIVERY_ALREADY_IN_STATUS: 'Delivery is already in the requested status',
  DELIVERY_STATUS_CONFLICT:
    'Delivery status was modified concurrently. Please refresh and try again',
  CANNOT_UPDATE_TERMINAL_STATUS:
    'Cannot change status of a completed or cancelled delivery',
  INVALID_STATUS_TRANSITION: 'Invalid delivery status transition',
  INVALID_DATE_FORMAT: 'Date must be in YYYY-MM-DD format',
  INVALID_CALENDAR_DATE: 'Please provide a valid calendar date',
  CONFLICTING_DATE_FILTERS:
    'Cannot combine exact date filter with fromDate or toDate',
  INVALID_DATE_RANGE: 'fromDate cannot be later than toDate',
  DUPLICATE_DELIVERY_IDS: 'Duplicate delivery IDs are not allowed',
} as const;
