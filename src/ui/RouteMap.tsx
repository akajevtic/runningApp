import { AppleMaps } from 'expo-maps';
import { View } from 'react-native';

import type { Fix } from '../core/track.ts';

const HEIGHT = 260;
const MAX_POINTS = 1500;
const ROUTE_COLOR = '#d0271d';

export function RouteMap({ fixes }: { fixes: Fix[] }) {
  const usable = fixes.filter((fix) => fix.accuracy !== null && fix.accuracy >= 0 && fix.accuracy <= 30);
  if (usable.length < 2) return null;
  const every = Math.ceil(usable.length / MAX_POINTS);
  const coordinates = usable
    .filter((_, i) => i % every === 0 || i === usable.length - 1)
    .map((fix) => ({ latitude: fix.lat, longitude: fix.lon }));

  const lats = coordinates.map((point) => point.latitude);
  const lons = coordinates.map((point) => point.longitude);
  const [south, north] = [Math.min(...lats), Math.max(...lats)];
  const [west, east] = [Math.min(...lons), Math.max(...lons)];
  const middle = (south + north) / 2;
  const span = Math.max((north - south) / Math.cos((middle * Math.PI) / 180), east - west, 0.002);
  const zoom = Math.log2((360 * HEIGHT) / (256 * span * 1.3));

  return (
    <View style={{ height: HEIGHT, borderRadius: 8, overflow: 'hidden' }}>
      <AppleMaps.View
        style={{ flex: 1 }}
        cameraPosition={{ coordinates: { latitude: middle, longitude: (west + east) / 2 }, zoom }}
        polylines={[{ id: 'route', coordinates, color: ROUTE_COLOR, width: 4 }]}
      />
    </View>
  );
}
