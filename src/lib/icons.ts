import {
  BarChart3, BedDouble, Bot, Building2, CalendarCheck, Globe, GraduationCap, Headset, IdCard,
  LifeBuoy, Magnet, Megaphone, MessageSquare, Phone, Plane, Share2, ShoppingCart, Sparkles,
  TrendingUp, Truck, UserSearch, Users, Utensils, Wallet, Workflow, Stethoscope, Store, Hotel,
  Car, Briefcase, Dumbbell, Scissors, type LucideIcon,
} from "lucide-react";

export const iconMap: Record<string, LucideIcon> = {
  "bar-chart-3": BarChart3,
  "bed-double": BedDouble,
  bot: Bot,
  "building-2": Building2,
  "calendar-check": CalendarCheck,
  globe: Globe,
  "graduation-cap": GraduationCap,
  headset: Headset,
  "id-card": IdCard,
  "life-buoy": LifeBuoy,
  magnet: Magnet,
  megaphone: Megaphone,
  message: MessageSquare,
  phone: Phone,
  plane: Plane,
  share: Share2,
  "share-2": Share2,
  "shopping-cart": ShoppingCart,
  sparkles: Sparkles,
  "trending-up": TrendingUp,
  truck: Truck,
  "user-search": UserSearch,
  users: Users,
  utensils: Utensils,
  wallet: Wallet,
  workflow: Workflow,
  stethoscope: Stethoscope,
  store: Store,
  hotel: Hotel,
  car: Car,
  briefcase: Briefcase,
  dumbbell: Dumbbell,
  scissors: Scissors,
};

export const iconNames = Object.keys(iconMap).sort();

export function getIcon(name?: string | null): LucideIcon {
  return (name && iconMap[name]) || Bot;
}
