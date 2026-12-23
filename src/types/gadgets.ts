// ============================================================
// Digital Creatives Hub Inventory & Borrowing System – TypeScript Interfaces
// ============================================================

export type AssetCategory =
  | 'interactive_display'
  | 'drawing_tablet'
  | 'computer'
  | 'action_camera'
  | 'camera'
  | 'smartphone'
  | 'drone'
  | 'webcam';

export type LocationMode = 'inside_only' | 'outside_only' | 'both';
export type BorrowLocation = 'inside' | 'outside';
export type ItemStatus = 'available' | 'borrowed' | 'maintenance' | 'broken' | 'retired';
export type BorrowingStatus = 'pending' | 'approved' | 'active' | 'returned' | 'overdue' | 'cancelled';
export type LateFeeUnit = 'hour' | 'day';
export type ReturnCondition = 'good' | 'minor_issues' | 'damaged_missing';

// ----- Database Row Types -----

export interface Asset {
  id: string;
  name: string;
  slug: string;
  category: AssetCategory;
  description: string | null;
  image_url: string | null;
  total_quantity: number;
  location_mode: LocationMode;
  requires_notice: string | null;
  is_active: boolean;
  included_items: string[];
  default_late_fee_rate: number | null;
  default_late_fee_unit: LateFeeUnit | null;
  created_at: string;
  updated_at: string;
  /** Joined from items table (virtual) */
  items?: Item[];
  /** Joined from pricing_config (virtual) */
  pricing?: PricingTier[];
}

export interface Item {
  id: string;
  asset_id: string;
  serial_number: string | null;
  asset_tag: string | null;
  status: ItemStatus;
  condition_notes: string | null;
  current_location: string; // e.g. "Hub Storage", "Room 204", "MSU-IIT Campus"
  created_at: string;
  updated_at: string;
  /** Joined */
  asset?: Asset;
}

export interface PricingTier {
  id: string;
  asset_id: string;
  location: BorrowLocation;
  duration_hours: number;
  duration_label: string;
  price: number;
  created_at: string;
}

export interface Borrowing {
  id: string;
  borrowing_reference: string;
  user_id: string | null;
  item_id: string;
  asset_id: string;
  usage_type: BorrowLocation;           // drives pricing (inside/outside)
  destination_location: string | null;   // actual place: "Room 204", "MSU-IIT Campus"
  start_time: string;
  end_time: string;
  actual_return_time: string | null;
  duration_hours: number;
  /** Hours an admin added after approval (already inside duration_hours). */
  extra_hours?: number;
  matched_tier_hours: number;
  total_price: number;
  status: BorrowingStatus;
  purpose: string | null;
  notes: string | null;
  approved_by: string | null;
  borrower_name: string | null;
  borrower_office: string | null;
  borrower_contact: string | null;
  device_operator_name: string | null;
  late_fee_rate: number | null;
  late_fee_unit: LateFeeUnit | null;
  return_condition: ReturnCondition | null;
  return_remarks: string | null;
  received_by: string | null;
  /** Why it was cancelled, and by whom (migration 078). */
  status_reason?: string | null;
  status_note?: string | null;
  status_changed_by?: 'guest' | 'admin' | 'system' | null;
  booking_id?: string | null;
  created_at: string;
  updated_at: string;
  /** Joined */
  item?: Item;
  asset?: Asset;
  /** @deprecated alias kept for backward compat in older components */
  location?: BorrowLocation;
}

// ----- Derived / UI Types -----

export interface AssetAvailability {
  asset: Asset;
  totalItems: number;
  availableItems: number;
  borrowedItems: number;
  maintenanceItems: number;
  brokenItems: number;
  /** Live, from get_gadget_availability (078). Absent until it loads. */
  freeNow?: number;
  lateUnits?: number;
  nextFreeAt?: string | null;
}

/** One row of get_gadget_availability(). */
export interface GadgetAvailabilityRow {
  asset_id: string;
  usable_units: number;
  free_now: number;
  late_units: number;
  next_free_at: string | null;
}

export interface PriceEstimate {
  durationHours: number;
  matchedTier: PricingTier;
  totalPrice: number;
}

export interface BorrowingFormData {
  assetId: string;
  usageType: BorrowLocation;          // pricing driver
  destinationLocation: string;        // mandatory text: where the item goes (Receiving Form "Venue")
  startTime: string;   // ISO string
  endTime: string;     // ISO string
  purpose: string;
  notes: string;
  quantity: number;
  borrowerName: string;
  borrowerOffice: string;
  borrowerContact: string;
  deviceOperatorName: string;
}

export const RETURN_CONDITION_LABELS: Record<ReturnCondition, string> = {
  good: 'Good Condition',
  minor_issues: 'Minor Issues',
  damaged_missing: 'Damaged / Missing Item(s)',
};

// Category metadata for display
export const CATEGORY_LABELS: Record<AssetCategory, string> = {
  interactive_display: 'Interactive Display',
  drawing_tablet: 'Drawing Tablet',
  computer: 'Computer',
  action_camera: 'Action Camera',
  camera: 'Camera',
  smartphone: 'Smartphone',
  drone: 'Drone',
  webcam: 'Webcam',
};

export const CATEGORY_ICONS: Record<AssetCategory, string> = {
  interactive_display: 'Monitor',
  drawing_tablet: 'PenTool',
  computer: 'Cpu',
  action_camera: 'Video',
  camera: 'Camera',
  smartphone: 'Smartphone',
  drone: 'Navigation',
  webcam: 'Webcam',
};
