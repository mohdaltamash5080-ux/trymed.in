import { Activity, Baby, Bandage, Droplets, Heart, HeartPulse, Pill, Scissors, Smile, Snowflake, Sparkles, Stethoscope, Sun, Thermometer, User, Utensils, Users, LucideIcon } from 'lucide-react';

const map: Record<string, LucideIcon> = {
  'fever-pain-relief': Thermometer, 'cold-cough': Snowflake, 'diabetes-care': Droplets, 'heart-care': HeartPulse,
  'vitamins-supplements': Sun, 'personal-care': Sparkles, 'skin-care': Heart, 'hair-care': Scissors, 'baby-care': Baby,
  'womens-health': Users, 'mens-health': User, 'first-aid': Bandage, 'digestive-care': Utensils,
  'healthcare-devices': Activity, 'dental-care': Smile, 'prescription-medicines': Stethoscope,
};
export const categoryIcon = (slug?: string): LucideIcon => (slug && map[slug]) || Pill;
