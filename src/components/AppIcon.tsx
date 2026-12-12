import {
  ArrowLeftRight,
  Bike,
  BookmarkCheck,
  Box,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Contrast,
  Database,
  Download,
  ExternalLink,
  FolderOpen,
  Home,
  Languages,
  type LucideIcon,
  Map as MapIcon,
  Minus,
  Moon,
  Plus,
  RefreshCw,
  Route,
  Search,
  Settings,
  Sun,
  SwatchBook,
  Tag,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';

interface AppIconProps {
  name: string;
  filled?: boolean;
  className?: string;
}

const ICON_MAP: Record<string, LucideIcon> = {
  home: Home,
  directions_bike: Route,
  pedal_bike: Bike,
  cloud_upload: CloudUpload,
  settings: Settings,
  translate: Languages,
  map: MapIcon,
  remove: Minus,
  add: Plus,
  close: X,
  chevron_left: ChevronLeft,
  chevron_right: ChevronRight,
  download: Download,
  delete: Trash2,
  badge: Tag,
  calendar_month: CalendarDays,
  light_mode: Sun,
  dark_mode: Moon,
  contrast: Contrast,
  folder_open: FolderOpen,
  sync: RefreshCw,
  database: Database,
  swap_horiz: ArrowLeftRight,
  open_in_new: ExternalLink,
  search: Search,
  deployed_code: Box,
  upload: Upload,
  bookmark_added: BookmarkCheck,
  user: User,
  swatch: SwatchBook,
};

export function AppIcon({ name, filled = false, className = 'text-[20px]' }: AppIconProps) {
  const Icon = ICON_MAP[name] ?? Box;

  return (
    <span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 leading-none select-none ${className}`}
    >
      <Icon
        className="w-[1em] h-[1em]"
        strokeWidth={filled ? 2.3 : 1.9}
        fill={filled ? 'currentColor' : 'none'}
        fillOpacity={filled ? 0.16 : 0}
      />
    </span>
  );
}
