import { format } from 'date-fns';
import { exportToCSV } from '../utils/csvExport';
import { inPeriod, type ExportPeriod } from './exportPeriod';
import type { Borrowing } from '../types/gadgets';

type ExportableBorrowing = Borrowing & {
  item?: { asset_tag?: string | null } | null;
  asset?: { name?: string } | null;
};

const stamp = (iso: string | null | undefined): string => (iso ? format(new Date(iso), 'yyyy-MM-dd HH:mm') : '');

/**
 * Writes the gadget borrowing log for a period as a CSV and returns how many
 * rows it contained (0 = nothing in that period, no file written). Loans are
 * counted by when they START. One function so the Gadgets page and the Logs
 * tab export exactly the same columns.
 */
export function exportBorrowingsCsv(borrowings: ExportableBorrowing[], period: ExportPeriod): number {
  const rows = borrowings
    .filter((b) => inPeriod(b.start_time, period))
    .sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime());
  if (rows.length === 0) return 0;

  exportToCSV(
    rows.map((b) => ({
      'Reference': b.borrowing_reference,
      'Gadget': b.asset?.name ?? '',
      'Item Tag': b.item?.asset_tag ?? '',
      'Borrower': b.borrower_name ?? '',
      'Office/Agency': b.borrower_office ?? '',
      'Contact': b.borrower_contact ?? '',
      'Location': (b.usage_type ?? '') === 'inside' ? 'Inside Hub' : 'Outside Hub',
      'Destination': b.destination_location ?? '',
      'Start': stamp(b.start_time),
      'End': stamp(b.end_time),
      'Checked in': stamp(b.actual_return_time),
      // The hours that count: the scheduled window, plus any time an admin
      // added — not when the item was physically checked in.
      'Hours': b.duration_hours,
      'Hours added': b.extra_hours ?? 0,
      'Fee': b.total_price,
      'Status': b.status,
      'Return condition': b.return_condition ?? '',
      'Purpose': b.purpose ?? '',
      'Notes': b.notes ?? '',
    })),
    `Gadget_Borrowings_${period.label}.csv`,
  );
  return rows.length;
}
