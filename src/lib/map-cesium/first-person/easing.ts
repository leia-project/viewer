/** Share of the way to a target covered in `dt` seconds, so movement is the same at any frame rate. */
export const easing = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
