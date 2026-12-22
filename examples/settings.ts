/** Shared by the examples: `PIXEL_RATIO=0.5 npm run examples` renders small and fast (1 = 1080p). */
export const pixelRatio = Number(process.env.PIXEL_RATIO ?? 1);
export const output = (name: string): string => `out/examples/${name}.mp4`;
