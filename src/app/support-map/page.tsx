import { SupportMapView } from '@/components/SupportMapView';

export const dynamic = 'force-dynamic';

export default function SupportMapPage() {
  const apiKey =
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ||
    '';

  return <SupportMapView apiKey={apiKey} />;
}
