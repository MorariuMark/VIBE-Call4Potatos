import { CROP_CONFIGS, FARM_ZONES, type CropId, type GridRotation, type ZoneId } from '@valleyyield/shared';
import { DomainError } from './repositories/FarmRepository.js';

export function assertNonEmptyString(val: unknown, field: string, maxLen = 128): string {
  if (typeof val !== 'string' || val.trim().length === 0 || val.length > maxLen) {
    throw new DomainError(400, 'INVALID_INPUT', `${field} must be a non-empty string`);
  }
  return val.trim();
}

export function assertPositiveInt(val: unknown, field: string, max = 100_000): number {
  if (typeof val !== 'number' || !Number.isInteger(val) || val <= 0 || val > max) {
    throw new DomainError(
      400,
      'INVALID_INPUT',
      `${field} must be a positive integer between 1 and ${max}`,
    );
  }
  return val;
}

export function assertNonNegativeFinite(val: unknown, field: string, max = 100_000): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0 || val > max) {
    throw new DomainError(
      400,
      'INVALID_INPUT',
      `${field} must be a finite number between 0 and ${max}`,
    );
  }
  return val;
}

export function assertPositiveFinite(val: unknown, field: string, max = 100_000): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0 || val > max) {
    throw new DomainError(
      400,
      'INVALID_INPUT',
      `${field} must be a positive finite number up to ${max}`,
    );
  }
  return val;
}

export function assertCropId(val: unknown, field = 'cropId'): CropId {
  if (typeof val !== 'string' || !(val in CROP_CONFIGS)) {
    throw new DomainError(400, 'INVALID_CROP', `${field} is not a valid crop`);
  }
  return val as CropId;
}

export function assertZoneId(val: unknown, field = 'zoneId'): ZoneId {
  if (typeof val !== 'string' || !(val in FARM_ZONES)) {
    throw new DomainError(400, 'INVALID_ZONE', `${field} is not a valid zone`);
  }
  return val as ZoneId;
}

export function assertGridCoord(val: unknown, field: string): number {
  if (typeof val !== 'number' || !Number.isInteger(val) || val < -100 || val > 100) {
    throw new DomainError(400, 'INVALID_COORD', `${field} must be an integer between -100 and 100`);
  }
  return val;
}

export function assertGridRotation(val: unknown): GridRotation {
  if (val !== 0 && val !== 90 && val !== 180 && val !== 270) {
    throw new DomainError(400, 'INVALID_ROTATION', 'rotation must be 0, 90, 180, or 270');
  }
  return val;
}
