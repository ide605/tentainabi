export type StarShape = 'circle' | 'cross' | 'star';

export interface GeolocationState {
  latitude: number;
  longitude: number;
}

export interface OrientationState {
  alpha: number | null; // Compass heading: 0-360
  beta: number | null;  // Pitch: -180 to 180
  gamma: number | null; // Roll: -90 to 90
}

export interface CelestialObject {
  name: string;
  type: 'star' | 'constellation';
  x: number; // Horizontal position on screen, from 0 (left) to 1 (right)
  y: number; // Vertical position on screen, from 0 (top) to 1 (bottom)
}
