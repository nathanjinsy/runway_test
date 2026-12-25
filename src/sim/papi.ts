/**
 * PAPI lights, built to the international airport standard (ICAO Annex 14, Volume I, 5.3.5.24 to 5.3.5.41).
 *
 * Four units stand in a row beside the runway. Each has a sharp beam that is white above a set angle and red below it.
 * The four angles differ, so the number of white lamps tells a pilot how the aircraft lies to the ideal 3 degree path:
 * 4 red = too low, 3 red = a little low, 2 and 2 = just right, 3 white = a little high, 4 white = too high.
 */
export const GLIDE = 3;
/** Switching angle of each unit in degrees, starting nearest the runway: 3°35', 3°15', 2°45' and 2°25', the set for large aircraft. */
export const PAPI_ANGLES = [3 + 35 / 60, 3 + 15 / 60, 2 + 45 / 60, 2 + 25 / 60] as const;
/** The colour changes within this angle: 3 minutes of arc. */
export const PAPI_CHANGE = 3 / 60;
/** Unit positions across the row from its middle, starting nearest the runway: 9 m apart. */
export const PAPI_OFFSETS = [-13.5, -4.5, 4.5, 13.5] as const;
/** Height of the lamps, "as low as possible". */
export const PAPI_HEIGHT = 0.6;

/** Angle in degrees at which the lamps see an eye at this height above the ground and distance along it. */
export const papiAngle = (eyeHeight: number, distance: number) => (Math.atan2(eyeHeight - PAPI_HEIGHT, distance) * 180) / Math.PI;
/** How many of the four units look white from there. */
export const whiteLamps = (eyeHeight: number, distance: number): number => PAPI_ANGLES.filter((a) => papiAngle(eyeHeight, distance) > a).length;
